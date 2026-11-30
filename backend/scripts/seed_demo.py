"""Opt-in demo only; refuses to seed unless --confirm-demo is supplied."""
import argparse
from datetime import date
from decimal import Decimal

from sqlalchemy import select, text

from app.core.db import SessionLocal
from app.models.entities import Profile, Role
from app.models.phase2 import Material, PurchaseOrder, Supplier
from app.schemas.admin import CustomerIn, JobCreate, RoleIn, TagIn
from app.services.admin import save_customer, save_job, save_role


def main() -> None:
    parser = argparse.ArgumentParser(description="Insert clearly labelled DEMO records")
    parser.add_argument("--confirm-demo", action="store_true", required=True)
    parser.parse_args()
    with SessionLocal() as db, db.begin():
        actor = db.scalar(select(Profile.id).join(Role).where(Role.is_system, Profile.is_active).limit(1))
        if actor is None:
            raise SystemExit("Create a Super Admin first")
        db.execute(text("SELECT set_config('app.current_user_id', :uid, true)"), {"uid": str(actor)})
        from app.models.entities import Job
        if db.scalar(select(Job.id).where(Job.job_number.like("DEMO-%")).limit(1)):
            raise SystemExit("Demo jobs already exist; no data inserted")
        customers = [save_customer(db, CustomerIn(name=f"DEMO Customer {n}")) for n in (1, 2)]
        for n in range(1, 4):
            save_job(db, JobCreate(job_number=f"DEMO-{n:03}", customer_id=customers[n % 2].id,
                                   po_number=f"DEMO-PO-{n}", po_value=Decimal("100000"),
                                   tags=[TagIn(tag_number=f"{n}01A", item_description="DEMO equipment",
                                               quantity=Decimal("1"), item_rate=Decimal("100000"))]))
        supplier = Supplier(name="DEMO Supplier", contact_person="DEMO Contact")
        material = Material(name="DEMO Steel", specification="DEMO 10mm", make="DEMO Make", unit_of_measure="kg")
        db.add_all([supplier, material])
        db.flush()
        db.add(PurchaseOrder(po_number="DEMO-PO-STOCK", po_date=date.today(), supplier_id=supplier.id, status="open"))
        for name in ("Accounts", "Sales", "Stores", "Production", "Quality"):
            if db.scalar(select(Role.id).where(Role.name == name)) is None:
                save_role(db, RoleIn(name=name, description="DEMO role; assign permissions before use"), actor)
    print("Inserted DEMO records, materials, supplier and purchase order. Demo roles intentionally start without permissions.")


if __name__ == "__main__":
    main()
