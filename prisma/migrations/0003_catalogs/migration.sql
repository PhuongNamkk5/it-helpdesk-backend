-- CreateTable
CREATE TABLE "categories" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "priorities" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sla_hours" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "priorities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tickets" (
    "id" SERIAL NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by_id" INTEGER NOT NULL,
    "category_id" INTEGER NOT NULL,
    "priority_id" INTEGER NOT NULL,

    CONSTRAINT "tickets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "categories_name_key" ON "categories"("name");

-- CreateIndex
CREATE UNIQUE INDEX "priorities_code_key" ON "priorities"("code");

-- CreateIndex
CREATE UNIQUE INDEX "priorities_name_key" ON "priorities"("name");

-- CreateIndex
CREATE INDEX "tickets_category_id_idx" ON "tickets"("category_id");

-- CreateIndex
CREATE INDEX "tickets_priority_id_idx" ON "tickets"("priority_id");

-- AddForeignKey
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_priority_id_fkey" FOREIGN KEY ("priority_id") REFERENCES "priorities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE priorities ADD CHECK (sla_hours > 0);
INSERT INTO priorities(code,name,sla_hours) VALUES
('LOW','Thấp',48),('MEDIUM','Trung bình',24),('HIGH','Cao',8),('URGENT','Khẩn cấp',4);

CREATE UNIQUE INDEX departments_normalized ON departments(lower(trim(name)));
CREATE UNIQUE INDEX categories_normalized ON categories(lower(trim(name)));
CREATE UNIQUE INDEX priorities_normalized ON priorities(lower(trim(name)));

-- Preserve historical links while preventing new assignments to disabled entries.
CREATE FUNCTION check_active_catalog() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'users' THEN
    IF TG_OP = 'INSERT' OR NEW.department_id IS DISTINCT FROM OLD.department_id THEN
      PERFORM 1 FROM departments WHERE id = NEW.department_id AND is_active FOR SHARE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Inactive department' USING ERRCODE = '23514'; END IF;
    END IF;
  ELSE
    IF TG_OP = 'INSERT' OR NEW.category_id IS DISTINCT FROM OLD.category_id THEN
      PERFORM 1 FROM categories WHERE id = NEW.category_id AND is_active FOR SHARE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Inactive category' USING ERRCODE = '23514'; END IF;
    END IF;
    IF TG_OP = 'INSERT' OR NEW.priority_id IS DISTINCT FROM OLD.priority_id THEN
      PERFORM 1 FROM priorities WHERE id = NEW.priority_id AND is_active FOR SHARE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Inactive priority' USING ERRCODE = '23514'; END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER active_department BEFORE INSERT OR UPDATE OF department_id ON users
FOR EACH ROW EXECUTE FUNCTION check_active_catalog();
CREATE TRIGGER active_ticket_catalog BEFORE INSERT OR UPDATE OF category_id,priority_id ON tickets
FOR EACH ROW EXECUTE FUNCTION check_active_catalog();
